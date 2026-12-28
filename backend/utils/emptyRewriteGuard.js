/**
 * Empty-rewrite guard (28 Dec 2026, Alekya verify5: 11 of 28 shipped
 * rewrites were empty).
 *
 * Contract for every SHIPPED bullet list (writer, fallback, critic
 * rollback, degraded, QA critic, report assembly): an entry never
 * ships with an empty rewrite. The shipped text is the first
 * non-empty rewrite alias; when every alias is empty the ORIGINAL
 * bullet text fills it (declared added metrics/keywords are cleared,
 * they claimed text that is not there) and the fill is flagged with
 * its count. An entry is removed only when the original is empty
 * too. Locked teaser entries are intentional redaction, never
 * filled. Non-string values are never coerced into fake text.
 */

const REWRITE_FIELDS = [
  'rewrittenText', 'readyToUseRewrite', 'rewritten', 'proposedRewrite',
  'rewrite', 'suggestedRewrite', 'improved', 'rewrittenBullet',
  'correctedText',
]
// Aliases every shipped entry carries, synced to the shipped text so
// no consumer reads an empty alias beside a filled one.
const CANONICAL_FIELDS = [
  'rewritten', 'rewrittenText', 'readyToUseRewrite', 'proposedRewrite',
  'rewrite',
]
const ORIGINAL_FIELDS = ['original', 'originalText']

const nonEmpty = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '')

export function shippedRewriteTextOf(bullet) {
  if (typeof bullet === 'string') return nonEmpty(bullet)
  if (!bullet || typeof bullet !== 'object') return ''
  for (const field of REWRITE_FIELDS) {
    const text = nonEmpty(bullet[field])
    if (text) return text
  }
  return ''
}

export function originalBulletTextOf(bullet) {
  if (!bullet || typeof bullet !== 'object') return ''
  for (const field of ORIGINAL_FIELDS) {
    const text = nonEmpty(bullet[field])
    if (text) return text
  }
  // `text` is the original on audit-shaped entries and mirrors the
  // rewrite on writer-shaped ones; either way it is real bullet text
  // and the last honest fill before removal.
  return nonEmpty(bullet.text)
}

// ── Shipped-text alias truth (28 Dec 2026, Alekya verify6) ─────────
// weaveGate said wovenTotal 5 and the clause WAS in
// allBulletRewrites.rewrite/rewritten/proposedRewrite/rewrittenText,
// yet a shipped-text audit counted 0: `text`/`original` carry the
// ORIGINAL on audit-shaped entries, and every transform stamped a
// different subset of aliases (weave append: rewritten+rewrittenText
// +text; scorecard: rewrite/rewritten/improved/proposedRewrite;
// mappedFresh: rewrittenText+readyToUseRewrite; DOCX lookup:
// rewritten first, no proposedRewrite). A consumer reading the
// wrong alias ships the original / a stale pre-weave text while the
// gate counts the weave. One shipped text, stamped into every
// alias consumers read, is the only truthful shape. `text` stays
// the original on audit-shaped entries (before/after); on
// writer-shaped entries (text != original) it mirrors the rewrite.
export const SHIPPED_REWRITE_FIELDS = [
  'proposedRewrite', 'rewrittenText', 'readyToUseRewrite', 'rewritten',
  'rewrite', 'improved', 'suggestedRewrite', 'correctedText',
  'rewrittenBullet', 'tailoredBullet', 'rewriteOption', 'upgrade',
]
const SYNC_FIELDS = [
  'proposedRewrite', 'rewrittenText', 'readyToUseRewrite', 'rewritten',
  'rewrite', 'improved',
]

/** Non-empty shipped-alias texts of an entry: [{field, text}]. */
export function shippedRewriteAliasesOf(bullet) {
  if (!bullet || typeof bullet !== 'object' || Array.isArray(bullet)) return []
  const out = []
  for (const field of SHIPPED_REWRITE_FIELDS) {
    const text = nonEmpty(bullet[field])
    if (text) out.push({ field, text })
  }
  return out
}

const declaredKeywordsOf = (bullet) => [...new Set([
  ...(Array.isArray(bullet?.addedKeywords) ? bullet.addedKeywords : []),
  ...(Array.isArray(bullet?.wovenMissingSkills) ? bullet.wovenMissingSkills : []),
].filter((k) => typeof k === 'string' && k.trim()).map((k) => k.trim()))]

/**
 * The ONE shipped text of an entry. When aliases diverge, the alias
 * carrying the declared added keywords wins (that is the weave the
 * gate/prep disclose — a stale alias without it must not ship);
 * ties break by SHIPPED_REWRITE_FIELDS priority (proposedRewrite
 * first, the same order finalBulletList/resolveBulletRewrites use).
 * `text` is only a last resort when it is not the original.
 */
export function resolveShippedRewriteText(bullet) {
  if (typeof bullet === 'string') return nonEmpty(bullet)
  const aliases = shippedRewriteAliasesOf(bullet)
  if (!aliases.length) {
    const text = nonEmpty(bullet?.text)
    const orig = nonEmpty(bullet?.original) || nonEmpty(bullet?.originalText)
    return text && text !== orig ? text : ''
  }
  const declared = declaredKeywordsOf(bullet)
  if (!declared.length) return aliases[0].text
  let best = aliases[0]
  let bestScore = -1
  for (const alias of aliases) {
    const low = alias.text.toLowerCase()
    const score = declared.filter((k) => low.includes(k.toLowerCase())).length
    if (score > bestScore) { best = alias; bestScore = score }
  }
  return best.text
}

/**
 * Stamp `text` (default: resolveShippedRewriteText) into every
 * canonical shipped alias + any other shipped alias already present,
 * so no consumer can read a stale/original alias beside the weave.
 * Audit-shaped `text` (== original) is left alone; writer-shaped
 * `text` mirrors the shipped text. Locked teaser entries untouched.
 * Mutates and returns the entry (callers pass their own copy).
 */
export function syncShippedRewriteAliases(bullet, text) {
  if (!bullet || typeof bullet !== 'object' || Array.isArray(bullet)) return bullet
  if (bullet.locked === true || bullet.__teaserLocked === true) return bullet
  const shipped = nonEmpty(text) || resolveShippedRewriteText(bullet)
  if (!shipped) return bullet
  for (const field of SYNC_FIELDS) bullet[field] = shipped
  for (const field of SHIPPED_REWRITE_FIELDS) {
    if (field in bullet) bullet[field] = shipped
  }
  if ('text' in bullet) {
    const orig = nonEmpty(bullet.original) || nonEmpty(bullet.originalText)
    const cur = nonEmpty(bullet.text)
    if (!cur || cur !== orig) bullet.text = shipped
  }
  return bullet
}

/**
 * Returns { bullets, filledCount, removedCount, filledIds,
 * removedIds, flag }. Input entries are not mutated; unchanged
 * entries keep their identity. `flag` is null when nothing filled
 * or removed, else one admin flag carrying the exact counts.
 */
export function ensureNonEmptyRewrites(list, { source = '' } = {}) {
  const bullets = []
  const filledIds = []
  const removedIds = []
  for (const entry of Array.isArray(list) ? list : []) {
    if (typeof entry === 'string') {
      if (entry.trim()) bullets.push(entry)
      else removedIds.push(null)
      continue
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      removedIds.push(null)
      continue
    }
    // Locked teaser redaction is deliberate: never fill, never drop.
    if (entry.locked === true || entry.__teaserLocked === true) {
      bullets.push(entry)
      continue
    }
    const shipped = shippedRewriteTextOf(entry)
    if (shipped) {
      // Fill only the EMPTY aliases; a distinct non-empty alias
      // (audit rewrite vs writer proposedRewrite) is never clobbered.
      const needsSync = CANONICAL_FIELDS.some((f) => !nonEmpty(entry[f]))
        || REWRITE_FIELDS.some((f) => f in entry && !nonEmpty(entry[f]))
      if (!needsSync) { bullets.push(entry); continue }
      const synced = { ...entry }
      for (const f of CANONICAL_FIELDS) {
        if (!nonEmpty(synced[f])) synced[f] = shipped
      }
      for (const f of REWRITE_FIELDS) {
        if (f in synced && !nonEmpty(synced[f])) synced[f] = shipped
      }
      if ('text' in synced && !nonEmpty(synced.text)
        && ('rewritten' in entry || 'rewrittenText' in entry)) {
        synced.text = shipped
      }
      bullets.push(synced)
      continue
    }
    const original = originalBulletTextOf(entry)
    if (!original) {
      removedIds.push(entry.bulletId || null)
      continue
    }
    const filled = {
      ...entry,
      addedMetrics: [],
      addedKeywords: [],
      wovenMissingSkills: [],
      suggestedBaseline: '',
      baselineBasis: '',
      metricNote: null,
      metricStatus: 'none',
      needsMetricConfirmation: false,
      rewriteSource: 'original_fallback',
      emptyRewriteFilled: true,
    }
    for (const f of CANONICAL_FIELDS) filled[f] = original
    for (const f of REWRITE_FIELDS) if (f in filled) filled[f] = original
    if ('text' in filled && !nonEmpty(filled.text)) filled.text = original
    if (!nonEmpty(filled.original)) filled.original = original
    if (!nonEmpty(filled.originalText)) filled.originalText = original
    filledIds.push(entry.bulletId || null)
    bullets.push(filled)
  }
  const filledCount = filledIds.length
  const removedCount = removedIds.length
  const flag = filledCount || removedCount ? {
    bulletId: null,
    kind: filledCount
      ? 'empty_rewrites_filled_from_original'
      : 'empty_rewrites_removed_no_original',
    count: filledCount + removedCount,
    filledCount,
    removedCount,
    bulletIds: [...filledIds, ...removedIds].filter(Boolean),
    ...(source ? { source } : {}),
    action: `${filledCount} shipped bullet(s) had an empty rewrite and were filled with the original bullet text${removedCount ? `; ${removedCount} entr${removedCount === 1 ? 'y was' : 'ies were'} removed because the original was empty too` : ''}${source ? ` (${source})` : ''}. Admin, check why the writer/fallback returned no rewrite for these pointers before sending.`,
  } : null
  return { bullets, filledCount, removedCount, filledIds, removedIds, flag }
}

export default {
  ensureNonEmptyRewrites, shippedRewriteTextOf, originalBulletTextOf,
  SHIPPED_REWRITE_FIELDS, shippedRewriteAliasesOf,
  resolveShippedRewriteText, syncShippedRewriteAliases,
}
