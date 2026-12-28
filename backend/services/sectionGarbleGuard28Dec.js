/**
 * Section garble guard (Lane D, 28 Dec 2026). Live six-resume verify
 * shipped summary garble shapes — unbalanced paren ("Power BI (DAX),
 * Power Query), KPI"), verb+noun mash ("cleaned and reconciliation
 * checks"), gerund stack ("achieving significant optimizing") — and
 * the same shapes had NO code check in diagnosis / plan / prep /
 * LinkedIn copy (only prompt lines). Deterministic, candidate-
 * agnostic detection + sentence-level clean for those sections.
 * Bullet/summary/wall/planner lanes own their own guards; this file
 * is only for the other sections. Small fault: clean the sentence,
 * never block the section.
 */
const PAST_VERBS = 'cleaned|built|led|managed|developed|created|delivered|improved|reduced|designed|implemented|maintained|automated|migrated|launched|owned|drove|ran|wrote|tested|deployed|configured|analyzed|analysed|prepared|handled|supported|trained|mentored|reviewed|tracked|reported|processed|resolved|fixed|shipped|scaled|optimized|optimised'
const NOUN_MASH = 'reconciliation|optimization|optimisation|automation|migration|implementation|configuration|validation|verification|documentation|reporting|monitoring|analysis|analytics|integration|deployment|maintenance|operations|compliance|governance|infrastructure|architecture|performance|quality|security|delivery|support|training|testing|development|engineering|management|planning|tracking|processing|resolution|escalation'

export const GARBLE_PATTERNS = [
  // "cleaned and reconciliation checks" — past verb + and + noun + noun
  { kind: 'verb_noun_garble',
    re: new RegExp(`\\b(?:${PAST_VERBS})\\s+and\\s+(?:${NOUN_MASH})\\s+\\w+`, 'i') },
  // "achieving significant optimizing" — gerund + adjective + gerund
  { kind: 'gerund_stack_garble',
    // second -ing must be a verb form, not a noun (reporting/planning…)
    re: /\b\w+ing\s+(?:significant|major|strong|great|better|overall|continuous|ongoing|effective|efficient|successful|rapid|steady|consistent|measurable|substantial)\s+(?!reporting\b|planning\b|tracking\b|monitoring\b|testing\b|training\b|engineering\b|marketing\b|processing\b|understanding\b)\w+ing\b/i },
  // "including X as part of this work" — machine tacked weave clause
  { kind: 'machine_clause',
    re: /,\s*including\s+[^,.]{1,60}\s+as part of this work\b/i },
  // truncated tail
  { kind: 'truncated_tail',
    re: /\bcovering about\s*\.?$|\b(?:from|and|the|with|to|for|of|using|via|through|a|an)\s*\.?$|\bfrom\s*\)/i },
  // "I have and guaranteed results" — auxiliary torn by strip
  { kind: 'aux_and_garble',
    re: /\b(?:have|has|had|is|are|was|were|am)\s+and\s+\w+/i },
  // hiring guarantee/prediction sentence in candidate copy
  { kind: 'guarantee_sentence',
    re: /\bguarantee[ds]?\b|\bwill (?:get|receive|land|secure) (?:a |an |the )?(?:job|offer|interview|callback)\b/i },
]

export function garbleIn(text) {
  const t = typeof text === 'string' ? text : ''
  if (!t.trim()) return []
  const out = []
  if (/\*\*|```|(?:^|\n)#{1,3}\s|\*[^*\n]{2,}\*/.test(t)) {
    out.push({ kind: 'markdown_leak', match: (t.match(/\*\*[^*]*\*\*|```|#{1,3}\s|\*[^*\n]{2,}\*/) || ['markdown'])[0] })
  }
  const open = (t.match(/\(/g) || []).length
  const close = (t.match(/\)/g) || []).length
  if (open !== close) out.push({ kind: 'unbalanced_paren', match: t.slice(0, 120) })
  for (const p of GARBLE_PATTERNS) {
    const m = p.re.exec(t)
    if (m) out.push({ kind: p.kind, match: m[0] })
  }
  return out
}

export const hasGarble = (text) => garbleIn(text).length > 0

/**
 * Clean one text field: strip markdown markers, drop garble
 * sentences, remove machine clause, balance stray parens by
 * dropping the torn segment. Returns { text, applied[] }.
 * Legit text (balanced parens, C#, percentages) is untouched.
 */
export function cleanSectionText(text) {
  if (typeof text !== 'string' || !text.trim()) return { text: text || '', applied: [] }
  const applied = []
  let out = text
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[\n.!?]\s*)#{1,3}\s+/g, '$1').replace(/\s+#{1,3}\s+/g, ' ')
    .replace(/\*([^*\n]{2,})\*/g, '$1')
    .replace(/\*\*/g, '').replace(/(^|\s)\*(?=\s|$)/g, '$1')
  if (out !== text) applied.push('stripped markdown')
  // Machine clause removal keeps the host sentence.
  const noMachine = out.replace(/,\s*including\s+[^,.]{1,60}\s+as part of this work(?=[,.]|$)/gi, '')
  if (noMachine !== out) { out = noMachine; applied.push('removed machine clause') }
  // Drop sentences carrying verb/noun or gerund-stack garble.
  const sentences = out.split(/(?<=[.!?])\s+/)
  const kept = sentences.filter((s) => {
    const g = garbleIn(s).filter((x) => ['verb_noun_garble', 'gerund_stack_garble', 'truncated_tail', 'aux_and_garble', 'guarantee_sentence'].includes(x.kind))
    if (g.length) applied.push(`dropped garble sentence (${g[0].kind})`)
    return !g.length
  })
  out = kept.join(' ')
  // Unbalanced paren: drop stray closers; close unclosed openers
  // at clause end. "(DAX), Power Query), KPI" -> "(DAX), Power Query, KPI".
  {
    let depth = 0; let rebuilt = ''
    for (const ch of out) {
      if (ch === '(') { depth++; rebuilt += ch }
      else if (ch === ')') {
        if (depth === 0) { applied.push('removed stray closing paren'); continue }
        depth--; rebuilt += ch
      } else rebuilt += ch
    }
    if (depth > 0) { rebuilt += ')'.repeat(depth); applied.push('closed unclosed paren') }
    out = rebuilt
  }
  out = out.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,;])\s*([,.;])/g, '$2').replace(/^\s*[,;|.-]+\s*/, '').trim()
  return { text: out, applied: [...new Set(applied)] }
}

export default { garbleIn, hasGarble, cleanSectionText, GARBLE_PATTERNS }
